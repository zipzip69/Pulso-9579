import { useEffect } from "react";
import { Text } from "react-native";
import { useRouter } from "expo-router";
export default function Callback() {
  const r = useRouter();
  useEffect(() => {
    r.replace("/");
  }, [r]);
  return <Text>Voltando ao Pulso…</Text>;
}
