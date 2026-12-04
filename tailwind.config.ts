import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    screens: {
      xs: "481px",
      sm: "640px",
      md: "768px",
      lg: "1024px",
      xl: "1280px",
      "2xl": "1536px",
    },
    extend: {
      colors: {
        brand: {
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
          // Compatibility aliases mapped cleanly to Dr Beepy's palette
          dark: "#B81D24",
          forest: "#96141A",
          lime: "#C59B27",
          accent: "#C59B27",
          light: "#FDF2F2",
          subtle: "#FAF8F4",
        },
        // Remapped heritage palette so existing class names stay cohesive
        forest: {
          950: "#1E1916",
          900: "#2C221E",
          850: "#3D2B24",
          800: "#96141A",
          700: "#B81D24",
          600: "#C8232B",
          500: "#D9383E",
          400: "#C59B27",
          300: "#D9B95B",
          200: "#EDE0B8",
          100: "#FDF2F2",
          50: "#FAF8F4",
        },
        /* Status colours for the 9-state system. Success green is pending client approval. */
        status: {
          success: "#2F6B3A",
          successLight: "#EEF5EF",
          warning: "#9E7B1B",
          warningLight: "#FBF7EA",
          error: "#96141A",
          errorLight: "#FDF2F2",
          info: "#1E1916",
          infoLight: "#F4F0E7",
        },
        cream: {
          50: "#FAF8F4",
          100: "#F4F0E7",
          200: "#E8E1D3",
          300: "#D8CEBA",
        },
        sage: {
          50: "#F5F2EB",
          100: "#ECE6D8",
          200: "#DDD3BF",
          300: "#C9BCA2",
        },
      },
      fontFamily: {
        serif: ["var(--font-playfair)", "Georgia", "Cambria", "serif"],
        sans: ["var(--font-inter)", "var(--font-tamil)", "system-ui", "-apple-system", "sans-serif"],
        handwriting: ["var(--font-caveat)", "cursive"],
      },
      spacing: {
        "4.5": "1.125rem",
      },
      /* Motion tokens (mirrored in globals.css :root and src/lib/motion.ts) */
      transitionDuration: {
        instant: "100ms",
        fast: "180ms",
        base: "280ms",
        slow: "450ms",
      },
      transitionTimingFunction: {
        standard: "cubic-bezier(0.2, 0, 0, 1)",
        entrance: "cubic-bezier(0.16, 1, 0.3, 1)",
        exit: "cubic-bezier(0.4, 0, 1, 1)",
      },
      boxShadow: {
        subtle: "0 2px 10px rgba(30, 25, 22, 0.04)",
        card: "0 4px 24px -4px rgba(30, 25, 22, 0.07)",
        "card-hover": "0 16px 36px -6px rgba(184, 29, 36, 0.14)",
        dropdown: "0 14px 44px -10px rgba(30, 25, 22, 0.16)",
        gold: "0 4px 20px -2px rgba(197, 155, 39, 0.22)",
        "gold-hover": "0 10px 30px -4px rgba(197, 155, 39, 0.35)",
      },
      animation: {
        "fade-in": "fadeIn 0.6s ease-out forwards",
        "slide-in-right": "slideInRight 420ms cubic-bezier(0.16, 1, 0.3, 1) both",
        shimmer: "shimmer 1.6s infinite",
        /* Token-based entrances (replace the never-installed tailwindcss-animate "animate-in" classes) */
        enter: "enter 280ms cubic-bezier(0.16, 1, 0.3, 1) both",
        "enter-scale": "enterScale 280ms cubic-bezier(0.16, 1, 0.3, 1) both",
        pop: "pop 450ms cubic-bezier(0.16, 1, 0.3, 1) both",
        shake: "shake 300ms cubic-bezier(0.2, 0, 0, 1) 1",
        "check-draw": "checkDraw 450ms cubic-bezier(0.2, 0, 0, 1) 120ms both",
        indeterminate: "indeterminate 1.6s cubic-bezier(0.2, 0, 0, 1) infinite",
      },
      keyframes: {
        slideInRight: {
          "0%": { transform: "translateX(48px)", opacity: "0" },
          "100%": { transform: "translateX(0)", opacity: "1" },
        },
        fadeIn: {
          "0%": { opacity: "0" },
          "100%": { opacity: "1" },
        },
        shimmer: {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
        enter: {
          "0%": { opacity: "0", transform: "translateY(8px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        enterScale: {
          "0%": { opacity: "0", transform: "scale(0.96)" },
          "100%": { opacity: "1", transform: "scale(1)" },
        },
        pop: {
          "0%": { transform: "scale(0.6)", opacity: "0" },
          "60%": { transform: "scale(1.08)", opacity: "1" },
          "100%": { transform: "scale(1)" },
        },
        shake: {
          "0%, 100%": { transform: "translateX(0)" },
          "25%": { transform: "translateX(-6px)" },
          "75%": { transform: "translateX(6px)" },
        },
        checkDraw: {
          "0%": { strokeDashoffset: "var(--check-length, 48)" },
          "100%": { strokeDashoffset: "0" },
        },
        indeterminate: {
          "0%": { transform: "translateX(-100%)" },
          "100%": { transform: "translateX(250%)" },
        },
      },
    },
  },
  plugins: [],
};

export default config;
