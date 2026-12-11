// Addresses of the app's pages, in one place.
// App.tsx routes to them, and vite.config.ts copies index.html into each one at build time: the host (Amplify)
// has no rewrite to index.html, so a direct visit or a refresh on /login needs a real /login/index.html file.
// Add new pages here. Pages with variable parts are served by 404.html instead.
export const PAGES = {
    home: '/',
    login: '/login',
    signup: '/signup',
    dashboard: '/dashboard',
    map: '/map',
    spot: '/spot',
    howItWorks: '/how-it-works',
    profile: '/profile',
    favourites: '/favourites',
    preferences: '/preferences',
    forgotPassword: '/forgot-password',
    resetPassword: '/reset-password',
    verifyEmail: '/verify-email',
} as const
