import { Redirect } from "expo-router";
import { useLang } from "../lang";
import { paths } from "../paths";

/** The apps have no use for the page that leads to them (AppPage.web.tsx): a link to it opens the listen page. */
export function AppPage() {
  return <Redirect href={paths.listen(useLang())} />;
}
