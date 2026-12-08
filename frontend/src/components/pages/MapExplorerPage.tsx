export default function MapExplorerPage() {
    return (
        <section>
            <h1 className="font-display text-3xl font-bold">Map Explorer</h1>
            <p className="mt-3 text-white/80">Explore the Mallorca GIS prototype. Depth and safety information is approximate; always check conditions on site.</p>
            <iframe
                title="Mallorca GIS map"
                src={`${import.meta.env.BASE_URL}gis-prototype/index.html`}
                className="mt-6 h-[75vh] min-h-[480px] w-full rounded-xl border border-white/10 bg-white"
            />
        </section>
    )
}