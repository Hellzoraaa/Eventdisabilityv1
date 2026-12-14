
import { Turnstile } from "@marsidev/react-turnstile";

interface TurnstileVerificationProps {
  onVerify: (token: string) => void;
  onExpire?: () => void;
}

export default function TurnstileVerification({
  onVerify,
  onExpire,
}: TurnstileVerificationProps) {
  const siteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY;

  if (!siteKey) {
    return (
      <p className="text-red-500 text-sm">
        Konfigurasi verifikasi belum tersedia.
      </p>
    );
  }

  return (
    <div className="my-4">
      <Turnstile
        siteKey={siteKey}
        onSuccess={onVerify}
        onExpire={() => {
          onExpire?.();
        }}
        onError={() => {
          onExpire?.();
        }}
        options={{
          theme: "light",
          size: "normal",
        }}
      />
    </div>
  );
}
