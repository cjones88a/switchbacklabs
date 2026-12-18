import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const nodeRequire = createRequire(import.meta.url);

type FontFile = {
  googleFontFileUrl: string;
  preloadFontFile: boolean;
  ext: string;
};

const { findFontFilesInCss } = nodeRequire(
  "next/dist/compiled/@next/font/dist/google/find-font-files-in-css.js",
) as {
  findFontFilesInCss: (css: string, subsets?: string[]) => FontFile[];
};

describe("Next Google font CSS discovery", () => {
  it("reads the extension from a normal font URL", () => {
    const files = findFontFilesInCss(
      "/* latin */\nsrc: url(https://fonts.gstatic.com/s/inter/v21/file.woff2) format('woff2');\n",
      ["latin"],
    );

    expect(files).toEqual([
      {
        googleFontFileUrl: "https://fonts.gstatic.com/s/inter/v21/file.woff2",
        preloadFontFile: true,
        ext: "woff2",
      },
    ]);
  });

  it("uses the format() hint when Google returns an extensionless font URL", () => {
    const files = findFontFilesInCss(
      "/* latin */\nsrc: url(https://fonts.gstatic.com/l/font?kit=UcCO3FwrK3iLTeHuS_nVMrMxCp50SjIw2boKoduKmMEVuLyfAZ9hiA&skey=c491285d6722e4fa&v=v20) format('woff2');\n",
      ["latin"],
    );

    expect(files).toHaveLength(1);
    expect(files[0]?.ext).toBe("woff2");
    expect(files[0]?.preloadFontFile).toBe(true);
    expect(files[0]?.googleFontFileUrl).toContain("/l/font?kit=");
  });

  it("does not index a regex miss on the font URL", () => {
    const loaderPath = nodeRequire.resolve(
      "next/dist/compiled/@next/font/dist/google/loader.js",
    );
    const source = readFileSync(loaderPath, "utf8");

    expect(source).not.toContain("exec(googleFontFileUrl)[1]");
    expect(source).toContain("preloadFontFile, ext");
  });
});
