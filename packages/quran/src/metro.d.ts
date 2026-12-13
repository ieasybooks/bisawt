// Metro's require.context, which apps/app's bundler reads where it is called: text.native.ts and text.web.ts.
declare namespace NodeJS {
  interface Require {
    context(
      path: string,
      recursive: boolean,
      filter: RegExp,
      mode?: "sync" | "lazy",
    ): {
      keys(): string[];
      <T>(key: string): T;
    };
  }
}
