export const BRAND = {
  name: "Dr Beppy's",
  // Tagline: PENDING client confirmation (Master Doc §16). Leave empty until supplied.
  tagline: "",
  // Approved logo (red wordmark). Transparent version for light/dark surfaces.
  logoPath: "/brand/dr-beppys-wordmark.png",
  // Approved logo exactly as supplied (red on black) — used for social/OG and structured data.
  logoSupplied: "/brand/dr-beppys-logo-approved.png",
  logoAlt: "Dr Beppy's Logo",
  domain: "drbeepys.com",
  // Contact details: PENDING client confirmation. Set in Admin > Settings or env; never hard-code.
  supportEmail: "",
  supportPhone: "",
  colors: {
    primary: "#B81D24",
    primaryDark: "#96141A",
    primaryLight: "#FDF2F2",
    gold: "#C59B27",
    goldDark: "#9E7B1B",
    goldLight: "#FBF7EA",
    green: "#2E6B34",
    greenMid: "#6BA32D",
    greenLight: "#EFF6ED",
    cream50: "#FAF8F4",
    cream100: "#F4F0E7",
    cream200: "#E8E1D3",
    stone: "#66584E",
    charcoal: "#1E1916",
  },
} as const;

