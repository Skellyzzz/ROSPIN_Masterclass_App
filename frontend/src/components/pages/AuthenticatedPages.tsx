export function PlaceholderPage({ title }: { title: string }) {
    return <section><h1 className="font-display text-3xl font-bold">{title}</h1><p className="mt-4 text-white/80">Coming soon.</p></section>
}

export function NotFoundPage() {
    return <section><h1 className="font-display text-3xl font-bold">Page not found</h1><p className="mt-4 text-white/80">This page does not exist.</p></section>
}