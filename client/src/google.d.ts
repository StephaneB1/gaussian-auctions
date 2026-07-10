// Minimal typings for Google Identity Services (loaded from gsi/client at runtime).
interface GoogleIdConfig {
  client_id: string;
  callback: (resp: { credential: string }) => void;
  auto_select?: boolean;
}
interface GoogleIdButtonOptions {
  type?: "standard" | "icon";
  theme?: "outline" | "filled_black" | "filled_blue";
  size?: "small" | "medium" | "large";
  text?: "signin_with" | "signup_with" | "continue_with";
  shape?: "rectangular" | "pill";
}
interface Window {
  google?: {
    accounts: {
      id: {
        initialize: (config: GoogleIdConfig) => void;
        renderButton: (parent: HTMLElement, options: GoogleIdButtonOptions) => void;
        prompt: () => void;
        disableAutoSelect: () => void;
      };
    };
  };
}
