import {randomBytes} from 'node:crypto';
import {accountStore} from './accounts.mjs';

const username = process.argv[2];
if (!username) {
  console.error('用法：node setup-admin.mjs <管理者帳號>');
  process.exitCode = 1;
} else {
  const store = accountStore('manager');
  try {
    const password = randomBytes(24).toString('base64url');
    const name = await store.create({username, password});
    console.log('管理者帳號 ' + name);
    console.log('初始密碼 ' + password);
    console.log('請將密碼保存在密碼管理器。此指令只顯示一次密碼。');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    store.db.close();
  }
}
