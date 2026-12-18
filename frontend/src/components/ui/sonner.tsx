import { Toaster } from "sonner";

type SonnerProps = React.ComponentProps<typeof Toaster>;

const Sonner = (props: SonnerProps) => {
  return <Toaster toastOptions={{ style: { background: "var(--popover)", color: "var(--foreground)", border: "1px solid var(--border)", fontFamily: "var(--font-interface)" } }} {...props} />;
};

export { Sonner };