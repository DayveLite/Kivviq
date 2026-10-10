import { LandingNav } from '@/components/LandingNav'
import { HeroSection } from '@/components/landing/HeroSection'
import { HowItWorksSection } from '@/components/landing/HowItWorksSection'
import { FeaturesSection } from '@/components/landing/FeaturesSection'
import { QuickStartSection } from '@/components/landing/QuickStartSection'
import { CTASection } from '@/components/landing/CTASection'

export default function LandingPage() {
  return (
    <div className="relative">
      <LandingNav />
      <HeroSection />
      <div className="bg-white">
        <HowItWorksSection />
        <FeaturesSection />
        <QuickStartSection />
        <CTASection />
      </div>
    </div>
  )
}