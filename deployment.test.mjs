import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp, rm} from 'node:fs/promises';
import {request} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';

const hostname = 'diet.example.com';
const origin = 'https://' + hostname;
const callback = '/api/account/google/callback';

async function start(directory, publicOrigin = '') {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    !/^(DIET_|PORT$|GEMINI_|GEOAPIFY_)/i.test(key)));
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: new URL('./', import.meta.url),
    env: {...env, PORT:'0', DIET_ADMIN_PORT:'0', DIET_HOST:'127.0.0.1',
      DIET_DATA_DIR:directory, DIET_PUBLIC_ORIGIN:publicOrigin,
      DIET_GOOGLE_CLIENT_ID:'test-id', DIET_GOOGLE_CLIENT_SECRET:'test-only'},
    stdio:['ignore','pipe','pipe']
  });
  const closed = once(child, 'close');
  const stop = async () => {
    child.kill();
    await closed;
  };
  let output = '', errors = '';
  child.stderr.on('data', chunk => { errors += chunk; });
  try {
    const ports = await new Promise((resolve, reject) => {
      child.on('error', reject);
      child.on('close', () => reject(new Error(errors)));
      child.stdout.on('data', chunk => {
        output += chunk;
        const adminPort = output.match(/127\.0\.0\.1:(\d+)\/admin\//)?.[1];
        const publicPort = output.match(/HTTP listener port: (\d+)/)?.[1] ??
          output.match(/http:\/\/127\.0\.0\.1:(\d+)\/\r?\n/)?.[1];
        if (publicPort && adminPort) resolve({port:Number(publicPort), adminPort:Number(adminPort)});
      });
    });
    return {...ports, stop};
  } catch (error) {
    await stop();
    throw error;
  }
}

function send(port, path, {host, method = 'GET', headers = {}, body} = {}) {
  return new Promise((resolve, reject) => {
    const req = request({hostname:'127.0.0.1', port, path, method,
      headers:{Host:host ?? `127.0.0.1:${port}`, ...headers}}, res => {
      let content = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { content += chunk; });
      res.on('end', () => resolve({status:res.statusCode, headers:res.headers, content}));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

test('HTTPS deployment, origin protection, admin separation and restart', {timeout:15000}, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'smart-diet-deploy-'));
  let app;
  try {
    app = await start(directory, origin);
    const call = (path, options) => send(app.port, path, {host:hostname, ...options});
    const post = (path, body, headers) => call(path, {method:'POST', body,
      headers:{'Content-Type':'application/json', ...headers}});
    assert.equal((await call('/healthz')).status, 200);
    assert.equal((await call('/')).status, 200);
    assert.equal((await call('/', {host:'another.example.com'})).status, 403);
    assert.equal((await call('/admin/')).status, 404);
    assert.equal((await send(app.adminPort, '/admin/')).status, 200);
    assert.equal((await call('/api/catalog')).status, 401);
    assert.equal((await post('/api/account/google/start', {mode:'login'})).status, 403);
    assert.equal((await post('/api/account/google/start', {mode:'login'},
      {Origin:'https://another.example.com'})).status, 403);
    const flow = await post('/api/account/google/start', {mode:'login'}, {Origin:origin});
    assert.equal(flow.status, 200);
    assert.match(flow.headers['set-cookie'][0], /HttpOnly; SameSite=Lax; Secure/);
    assert.equal(new URL(JSON.parse(flow.content).url).searchParams.get('redirect_uri'), origin + callback);
    assert.equal((await call(callback + '?state=invalid')).headers.location, '/?google=expired');

    const registered = await post('/api/account/register',
      {username:'deploy-test', password:'local-test-only-password'}, {Origin:origin});
    assert.equal(registered.status, 200);
    assert.match(registered.headers['set-cookie'][0], /HttpOnly; SameSite=Strict; Secure/);
    const cookie = registered.headers['set-cookie'][0].split(';')[0];
    assert.equal((await call('/api/catalog', {headers:{Cookie:cookie}})).status, 200);
    assert.equal((await call('/api/catalog',
      {headers:{Cookie:cookie, 'Sec-Fetch-Site':'cross-site'}})).status, 403);
    await app.stop();
    app = await start(directory, origin);
    const session = await call('/api/account/session', {headers:{Cookie:cookie}});
    assert.equal(JSON.parse(session.content).username, 'deploy-test');
    assert.equal(JSON.parse(session.content).googleReady, true);
  } finally {
    if (app) await app.stop();
    await rm(directory, {recursive:true, force:true});
  }
});

test('loopback mode keeps local sign-in and callback', {timeout:15000}, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'smart-diet-loopback-'));
  let app;
  try {
    app = await start(directory);
    const flow = await send(app.port, '/api/account/google/start', {
      method:'POST', body:{mode:'login'}, headers:{'Content-Type':'application/json'}
    });
    assert.equal(flow.status, 200);
    assert.doesNotMatch(flow.headers['set-cookie'][0], /; Secure/);
    assert.equal(new URL(JSON.parse(flow.content).url).searchParams.get('redirect_uri'),
      `http://127.0.0.1:${app.port}${callback}`);
  } finally {
    if (app) await app.stop();
    await rm(directory, {recursive:true, force:true});
  }
});
