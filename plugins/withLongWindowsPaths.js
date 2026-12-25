const { withGradleProperties } = require('expo/config-plugins');

const KEY = 'android.cmakeVersion';

/**
 * Lets the Android app build on Windows. Android's standard CMake comes with a ninja tool
 * that cannot handle paths over 260 characters, and this newer one can. Other systems, such
 * as Expo's build servers, keep the standard version.
 * https://docs.expo.dev/troubleshooting/windows-long-paths/
 */
module.exports = (config) =>
  withGradleProperties(config, (config) => {
    config.modResults = config.modResults.filter((item) => item.key !== KEY);
    if (process.platform === 'win32') {
      config.modResults.push({ type: 'property', key: KEY, value: '3.31.6' });
    }
    return config;
  });
