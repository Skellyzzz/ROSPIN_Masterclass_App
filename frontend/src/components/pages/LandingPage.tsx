import PublicNavbar from '@/components/layout/PublicNavbar'
import Footer from '@/components/layout/Footer'
import Hero from '@/components/landing/Hero'
import Features from '@/components/landing/Features'
import About from '@/components/landing/About'

export default function LandingPage() {
    return (
        <>
            <PublicNavbar />
            <main>
                <Hero />
                <Features />
                <About />
            </main>
            <Footer />
        </>
    )
}
