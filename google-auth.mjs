import {createHash, createPublicKey, randomBytes, verify} from 'node:crypto';
import {RequestError, requireLoopbackRequest} from './accounts.mjs';

const callbackPath = '/api/account/google/callback';
const tokenEndpoint = 'https://oauth2.googleapis.com/token';
const keysEndpoint = 'https://www.googleapis.com/oauth2/v3/certs';
const freshSecret = () => randomBytes(32).toString('base64url');
const seconds = () => Math.floor(Date.now() / 1000);
const cookieName = 'diet_google_flow';
const lifetime = 300;

export function googleAuth(users, localPort, publicOrigin) {
  const clientId = process.env.DIET_GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.DIET_GOOGLE_CLIENT_SECRET?.trim();
  let configuredRedirect;
  try {
    if (process.env.DIET_GOOGLE_REDIRECT_URI) {
      configuredRedirect = new URL(process.env.DIET_GOOGLE_REDIRECT_URI);
      const validOrigin = publicOrigin ? configuredRedirect.origin === publicOrigin.origin :
        configuredRedirect.protocol === 'http:' && ['127.0.0.1','localhost'].includes(configuredRedirect.hostname);
      if (!validOrigin ||
          configuredRedirect.pathname !== callbackPath || configuredRedirect.username || configuredRedirect.password ||
          configuredRedirect.search || configuredRedirect.hash) throw new Error('Invalid OAuth redirect');
    }
  } catch {
    if (publicOrigin) throw new Error('DIET_GOOGLE_REDIRECT_URI 必須與正式 HTTPS 網址及回呼路徑相符。');
    console.error('DIET_GOOGLE_REDIRECT_URI 必須是本機的 Google OAuth 回呼網址。');
    return {status:()=>({googleReady:false})};
  }
  const enabled = Boolean(clientId && clientSecret);
  const flows = new Map();
  let keys = [], keyExpiry = 0, keyRequest;

  function redirectUri() {
    return configuredRedirect?.href ??
      (publicOrigin ? publicOrigin.origin : `http://127.0.0.1:${localPort()}`) + callbackPath;
  }

  function status(req) {
    if (!enabled) return {googleReady:false};
    const origin = new URL(redirectUri()).origin;
    const scheme = publicOrigin ? 'https://' : 'http://';
    return {googleReady:origin === scheme + req.headers.host, googleOrigin:origin};
  }

  function setFlowCookie(res, value, age) {
    res.setHeader('Set-Cookie', `${cookieName}=${value}; Path=${callbackPath}; Max-Age=${age}; HttpOnly; SameSite=Lax${publicOrigin ? '; Secure' : ''}`);
  }

  function start(req, res, mode, username) {
    const config = status(req);
    if (!config.googleReady) throw new RequestError(503, 'Google 登入尚未在這個網址啟用。');
    if (!['login','link'].includes(mode)) throw new RequestError(400, '無法啟動 Google 登入。');
    const signedIn = users.session(req);
    if (mode === 'link' && (!signedIn || signedIn.username !== username)) {
      throw new RequestError(401, '請先登入原本的帳號再綁定。');
    }
    if (mode === 'login' && signedIn) throw new RequestError(409, '請登出目前帳號後再使用 Google 登入。');
    const now = seconds();
    for (const [key, flow] of flows) if (flow.expires <= now) flows.delete(key);
    if (flows.size >= 128) throw new RequestError(429, 'Google 登入使用次數過多，請稍候再試。');
    const state = freshSecret(), browser = freshSecret(), nonce = freshSecret(), verifier = freshSecret();
    const binding = signedIn ? {username:signedIn.username, token:users.currentToken(req)} : null;
    flows.set(state, {browser, nonce, verifier, binding, expires:now + lifetime});
    setFlowCookie(res, browser, lifetime);
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({client_id:clientId,redirect_uri:redirectUri(),response_type:'code',
      scope:'openid',state,nonce,prompt:'select_account',code_challenge_method:'S256',
      code_challenge:createHash('sha256').update(verifier).digest('base64url')}).toString();
    return {url:url.href};
  }

  async function signingKey(kid) {
    if (keyExpiry > seconds()) return keys.find(key => key.kid === kid);
    if (!keyRequest) {
      keyRequest = (async()=>{
        const response = await fetch(keysEndpoint,{signal:AbortSignal.timeout(8000),redirect:'error'});
        if (!response.ok) throw new Error('Google signing keys unavailable');
        keys = (await response.json()).keys.filter(key=>key.kty==='RSA'&&key.use==='sig');
        const maxAge = Number(response.headers.get('cache-control')?.match(/max-age=(\d+)/)?.[1] ?? 60);
        keyExpiry = seconds() + Math.min(maxAge,3600);
      })().finally(()=>{keyRequest=undefined});
    }
    await keyRequest;
    return keys.find(key=>key.kid===kid);
  }

  async function googleSubject(code, flow) {
    const result = await fetch(tokenEndpoint,{
      method:'POST',body:new URLSearchParams({client_id:clientId,client_secret:clientSecret,
        code,grant_type:'authorization_code',redirect_uri:redirectUri(),code_verifier:flow.verifier}),
      signal:AbortSignal.timeout(12000),redirect:'error'
    });
    if (!result.ok) throw new Error('Google token exchange failed');
    const {id_token:token} = await result.json();
    if (typeof token !== 'string' || token.length > 10000) throw new Error('Invalid Google token');
    const parts=token.split('.');
    if (parts.length!==3 || parts.some(part=>!/^[A-Za-z0-9_-]+$/.test(part))) throw new Error('Invalid Google token');
    const [header, payload, signature] = parts;
    const {alg,kid} = JSON.parse(Buffer.from(header,'base64url'));
    if (alg !== 'RS256' || typeof kid !== 'string') throw new Error('Invalid Google signature');
    const key = await signingKey(kid);
    if (!key || !verify('RSA-SHA256',Buffer.from(header+'.'+payload),
      createPublicKey({key,format:'jwk'}),Buffer.from(signature,'base64url'))) throw new Error('Invalid Google signature');
    const tokenData = JSON.parse(Buffer.from(payload,'base64url'));
    const {iss,aud,azp,exp,iat,nonce,sub} = tokenData;
    const now=seconds();
    if (!['https://accounts.google.com','accounts.google.com'].includes(iss) || aud!==clientId ||
        (azp!=null&&azp!==clientId) || !Number.isSafeInteger(exp) || exp<=now ||
        !Number.isSafeInteger(iat) || iat>now+60 || nonce!==flow.nonce ||
        typeof sub!=='string' || !sub || sub.length>255) throw new Error('Invalid Google claims');
    return sub;
  }

  async function callback(req, res, params) {
    if (!publicOrigin) requireLoopbackRequest(req);
    if (!status(req).googleReady) throw new RequestError(503, 'Google 登入尚未在這個網址啟用。');
    const state = params.get('state');
    const flow = flows.get(state);
    const browser = (req.headers.cookie??'').split(';').map(v=>v.trim())
      .filter(v=>v.startsWith(cookieName+'='));
    if (!flow || flow.expires<=seconds() || browser.length!==1 || browser[0]!==cookieName+'='+flow.browser) {
      return 'expired';
    }
    flows.delete(state);
    setFlowCookie(res,'',0);
    if (params.has('error')) return params.get('error')==='access_denied'?'cancelled':'failed';
    const code=params.get('code');
    if (!code || code.length>2048) return 'failed';
    try {
      const subject=await googleSubject(code,flow);
      const username=users.googleAccount(subject,flow.binding);
      if (!flow.binding) {
        const cleared=res.getHeader('Set-Cookie');
        users.begin(req,res,username);
        res.setHeader('Set-Cookie',[cleared,res.getHeader('Set-Cookie')]);
      }
      return flow.binding?'linked':'signed-in';
    } catch (error) {
      if (error.status===409) return 'already-linked';
      if (error.status===401) return 'expired';
      return 'failed';
    }
  }

  return {status,start,callback};
}
