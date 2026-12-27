import { StatusBar } from 'expo-status-bar';
import { useRef } from 'react';
import { Linking, StyleSheet, useColorScheme, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

import { answer } from './src/bridge';
import html from './src/webApp.generated';

const ORIGIN = 'https://trip-planner.local/';

function Planner() {
  const web = useRef(null);
  const insets = useSafeAreaInsets();
  const dark = useColorScheme() === 'dark';

  // The planner itself is the only page allowed in here. Maps, websites, tel: and mailto: go to their own apps.
  const allow = ({ url }) => {
    if (url.startsWith(ORIGIN) || url === 'about:blank') return true;
    if (/^(https?|tel|mailto):/i.test(url)) Linking.openURL(url).catch(() => {});
    return false;
  };

  return (
    <View style={[styles.fill, { paddingTop: insets.top, backgroundColor: dark ? '#17397f' : '#17459e' }]}>
      <StatusBar style="light" />
      <WebView
        ref={web}
        style={styles.fill}
        source={{ html, baseUrl: ORIGIN }}
        originWhitelist={['*']}
        onShouldStartLoadWithRequest={allow}
        onMessage={async e => {
          const js = await answer(e.nativeEvent.data);
          web.current?.injectJavaScript(js);
        }}
        onContentProcessDidTerminate={() => web.current?.reload()}
        setSupportMultipleWindows={false}
        domStorageEnabled
        bounces={false}
        overScrollMode="never"
      />
      <View style={{ height: insets.bottom, backgroundColor: dark ? '#0f141d' : '#fff' }} />
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <Planner />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
