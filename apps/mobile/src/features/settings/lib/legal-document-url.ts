const marketingSiteUrl = process.env.EXPO_PUBLIC_MARKETING_SITE_URL?.trim();
const legalBase =
  marketingSiteUrl && URL.canParse(marketingSiteUrl) ? new URL(marketingSiteUrl) : null;
const legalUrls =
  legalBase?.protocol === "https:" && !legalBase.username && !legalBase.password
    ? ["legal", "privacy-policy", "terms-of-service", "security-policy"].map((path) =>
        new URL(path, legalBase.origin + legalBase.pathname.replace(/\/*$/, "/")).toString(),
      )
    : [];

export const LEGAL_URL = legalUrls[0] ?? null;
function webDocumentIdentity(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;

    const pathname = url.pathname.replace(/\/+$/, "") || "/";
    return `${url.origin}${pathname}`;
  } catch {
    return null;
  }
}

const ALLOWED_LEGAL_DOCUMENT_IDENTITIES = new Set(
  legalUrls.map(webDocumentIdentity).filter((value): value is string => value !== null),
);

export function isLegalDocumentUrl(value: string): boolean {
  const identity = webDocumentIdentity(value);
  return identity !== null && ALLOWED_LEGAL_DOCUMENT_IDENTITIES.has(identity);
}
