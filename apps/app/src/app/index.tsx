import { Redirect } from "expo-router";
import { useLang } from "../lang";
import { paths } from "../paths";

/** The listen page in the interface's language. */
export default function Start() {
  return <Redirect href={paths.listen(useLang())} />;
}
