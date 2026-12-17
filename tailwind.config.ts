import type { Config } from "tailwindcss";
import plugin from "tailwindcss/plugin";

export default {
  darkMode: ["class"],
  content: ["./pages/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./app/**/*.{ts,tsx}", "./src/**/*.{ts,tsx}"],
  prefix: "",
  theme: {
    container: {
      center: true,
      padding: "2rem",
      screens: {
        "2xl": "1400px",
      },
    },
    extend: {
      fontFamily: {
        sans: ['Helvetica Neue', 'Arial', 'sans-serif'],
      },
      colors: {
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        chart: {
          "1": "hsl(var(--chart-1))",
          "2": "hsl(var(--chart-2))",
          "3": "hsl(var(--chart-3))",
          "4": "hsl(var(--chart-4))",
          "5": "hsl(var(--chart-5))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        "fade-in": {
          from: { opacity: "0", transform: "translateY(10px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "slide-in": {
          from: { opacity: "0", transform: "translateX(-10px)" },
          to: { opacity: "1", transform: "translateX(0)" },
        },
        "pulse-glow": {
          "0%, 100%": { boxShadow: "0 0 18px hsl(var(--primary) / 0.14)" },
          "50%": { boxShadow: "0 0 28px hsl(var(--primary) / 0.26)" },
        },
        "stat-pop": {
          "0%": { transform: "scale(0.5)", opacity: "0" },
          "50%": { transform: "scale(1.15)" },
          "100%": { transform: "scale(1)", opacity: "1" },
        },
        "stat-fade-out": {
          "0%": { opacity: "1" },
          "100%": { opacity: "0" },
        },
        "intro-bounce": {
          "0%": { transform: "translateY(-100vh)", opacity: "0" },
          "20%": { transform: "translateY(0)", opacity: "1" },
          "40%": { transform: "translateY(-30%)" },
          "60%": { transform: "translateY(0)" },
          "80%": { transform: "translateY(-10%)" },
          "100%": { transform: "translateY(0)" },
        },
        "spotlight-on": {
          "0%": { opacity: "0", transform: "scale(0.5)" },
          "100%": { opacity: "0.3", transform: "scale(1)" },
        },
        "shimmer": {
          "0%": { backgroundPosition: "-200% 0" },
          "100%": { backgroundPosition: "200% 0" },
        },
        "fire-flicker": {
          "0%, 100%": { 
            opacity: "1",
            transform: "scaleY(1) translateY(0)",
          },
          "25%": { 
            opacity: "0.8",
            transform: "scaleY(1.1) translateY(-2px)",
          },
          "50%": { 
            opacity: "0.9",
            transform: "scaleY(0.95) translateY(1px)",
          },
          "75%": { 
            opacity: "0.85",
            transform: "scaleY(1.05) translateY(-1px)",
          },
        },
        "ring-pulse": {
          "0%, 100%": { 
            opacity: "0.4",
            transform: "scale(1)",
          },
          "50%": { 
            opacity: "0.8",
            transform: "scale(1.05)",
          },
        },
        "bounce-select": {
          "0%": { transform: "scale(1)" },
          "25%": { transform: "scale(1.15)" },
          "50%": { transform: "scale(0.95)" },
          "75%": { transform: "scale(1.05)" },
          "100%": { transform: "scale(1)" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "fade-in": "fade-in 0.5s ease-out forwards",
        "slide-in": "slide-in 0.3s ease-out forwards",
        "pulse-glow": "pulse-glow 2s ease-in-out infinite",
        "stat-pop": "stat-pop 0.3s ease-out forwards",
        "stat-fade-out": "stat-fade-out 0.3s ease-out forwards",
        "intro-bounce": "intro-bounce 1.5s ease-out forwards",
        "spotlight-on": "spotlight-on 1s ease-out forwards",
        "shimmer": "shimmer 2s linear infinite",
        "fire-flicker": "fire-flicker 0.5s ease-in-out infinite",
        "ring-pulse": "ring-pulse 2.5s ease-in-out infinite",
        "bounce-select": "bounce-select 0.3s ease-out",
      },
    },
  },
  plugins: [
    require("tailwindcss-animate"),
    // A phone held sideways: much wider than tall. A variant, not a screen: a raw
    // screen switches off every min-[..] and max-[..] class in the app.
    plugin(({ addVariant }) => addVariant("widescreen", "@media (min-aspect-ratio: 2/1)")),
  ],
} satisfies Config;
