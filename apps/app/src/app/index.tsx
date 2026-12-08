import { StyleSheet, Text, View } from "react-native";

export default function Listen() {
  return (
    <View style={styles.page}>
      <Text style={styles.name}>بصوت</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, alignItems: "center", justifyContent: "center" },
  name: { fontSize: 40 },
});
