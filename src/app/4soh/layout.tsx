import { THEME_INIT_SCRIPT } from "./theme";
import { ThemeSync } from "./ThemeToggle";
import "./theme.css";

export default function FourSohLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      <ThemeSync />
      {children}
    </>
  );
}
