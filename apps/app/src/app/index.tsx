import { Redirect } from "expo-router";
import { preferredLang } from "../lang";
import { paths } from "../paths";

/** The listen page in the phone's or browser's language. */
export default function Start() {
  return <Redirect href={paths.listen(preferredLang())} />;
}
