// app.json holds the settings. The Expo project is linked by environment variable,
// so GitHub Actions can publish without anyone editing a file.
module.exports = ({ config }) => {
  const projectId = process.env.EAS_PROJECT_ID || config.extra?.eas?.projectId;
  if (!projectId) return config;
  return {
    ...config,
    updates: { ...config.updates, url: `https://u.expo.dev/${projectId}` },
    extra: { ...config.extra, eas: { ...config.extra?.eas, projectId } },
  };
};
