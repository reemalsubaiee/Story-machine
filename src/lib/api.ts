import Constants from 'expo-constants';
import { Platform } from 'react-native';

/** The live site whose server routes the installed phone app talks to. */
const LIVE_SITE = process.env.EXPO_PUBLIC_API_ORIGIN || 'https://moonbeam-stories.vercel.app';

/**
 * The full address of one of our server routes (src/app/api): the same site on the
 * web, the dev server's address while developing on a phone, and the live site in an
 * installed app (which has no dev server).
 */
export function apiUrl(path: string) {
  if (Platform.OS === 'web') return path;
  const host = __DEV__ ? Constants.expoConfig?.hostUri : undefined;
  return host ? `http://${host}${path}` : `${LIVE_SITE}${path}`;
}
