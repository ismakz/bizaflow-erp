export interface ThemeSettings {
    primaryColor: string;
    sidebarBg: string;
    textColor: string;
    bgColor: string;
    cardBg: string;
    borderColor: string;
    branding?: {
        frontendLogo?: string;
        frontendLogoWidth?: number;
        frontendLogoHeight?: number;
        backendLogo?: string;
        backendLogoWidth?: number;
        backendLogoHeight?: number;
    };
}

export const defaultDarkTheme: ThemeSettings = {
    primaryColor: "#14B8A6",
    sidebarBg: "#0A192F",
    textColor: "#F1F5F9",
    bgColor: "#0A192F",
    cardBg: "#112240",
    borderColor: "rgba(30, 58, 138, 0.2)"
};

export const defaultLightTheme: ThemeSettings = {
    primaryColor: "#14B8A6",
    sidebarBg: "#F8FAFC",
    textColor: "#1E293B",
    bgColor: "#FFFFFF",
    cardBg: "#F1F5F9",
    borderColor: "rgba(203, 213, 225, 0.5)"
};
