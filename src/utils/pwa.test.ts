import test from 'node:test';
import assert from 'node:assert/strict';
import { detectInstallPlatform, isInAppBrowser, isStandaloneDisplay } from './pwa';

test('PWA 기기 판별: 아이폰, 아이패드, 안드로이드, 데스크톱을 구분한다', () => {
  assert.equal(
    detectInstallPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15'),
    'ios',
  );
  assert.equal(
    detectInstallPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', 5),
    'ios',
  );
  assert.equal(
    detectInstallPlatform('Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 Chrome/124.0'),
    'android',
  );
  assert.equal(
    detectInstallPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/124.0', 0),
    'desktop',
  );
});

test('PWA 인앱 브라우저 판별: 카카오톡·인스타 인앱 브라우저를 감지한다', () => {
  assert.equal(isInAppBrowser('Mozilla/5.0 (iPhone) KAKAOTALK 10.5.0'), true);
  assert.equal(isInAppBrowser('Mozilla/5.0 (Linux; Android 14) Chrome/124.0 Mobile Safari/537.36'), false);
});

test('PWA 설치 여부 판별: standalone 모드면 이미 설치된 것으로 본다', () => {
  assert.equal(isStandaloneDisplay(true, false), true);
  assert.equal(isStandaloneDisplay(false, true), true);
  assert.equal(isStandaloneDisplay(false, false), false);
  assert.equal(isStandaloneDisplay(false, undefined), false);
});
