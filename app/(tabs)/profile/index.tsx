/** `/profile` forwards to the default tab so every tab has its own address. */
import { Redirect } from 'expo-router';

export default function ProfileIndex() {
  return <Redirect href="/profile/listings" />;
}
