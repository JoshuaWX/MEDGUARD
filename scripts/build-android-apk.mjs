import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  console.log('Usage: npm run mobile:apk -- [gradle args]');
  console.log('Builds the signed release APK with CWD mobile-expo/android so sentry.gradle resolves.');
  process.exit(0);
}

const androidDir = join(process.cwd(), 'mobile-expo', 'android');
if (!existsSync(androidDir)) {
  console.error('mobile-expo/android is missing. Run `npx expo prebuild --platform android` first.');
  process.exit(1);
}

const wrapper = process.platform === 'win32' ? join(androidDir, 'gradlew.bat') : join(androidDir, 'gradlew');
const result = spawnSync(wrapper, ['assembleRelease', '--console=plain', ...args], {
  cwd: androidDir,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}
process.exit(result.status ?? 1);
