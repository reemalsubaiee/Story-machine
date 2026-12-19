import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * The full address of one of our server routes (src/app/api): the same site on the
 * web, and the dev server's address on a phone.
 */
export function apiUrl(path: string) {
  if (Platform.OS === 'web') return path;
  const host = Constants.expoConfig?.hostUri;
  return host ? `http://${host}${path}` : path;
}
