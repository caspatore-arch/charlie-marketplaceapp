/** `/community` forwards to the default feed so each feed has its own address. */
import { Redirect } from 'expo-router';

export default function CommunityIndex() {
  return <Redirect href="/community/sellers" />;
}
