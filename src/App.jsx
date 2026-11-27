import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AnimatePresence } from 'framer-motion'
import IntroLoader, { INTRO_SEEN_KEY, shouldSkipIntro } from './components/IntroLoader.jsx'
import Navbar from './components/Navbar.jsx'
import Footer from './components/Footer.jsx'
import PageTransition from './components/PageTransition.jsx'
import { useLang } from './i18n/index.jsx'
import FloatingContact from './components/FloatingContact.jsx'
import Home from './pages/Home.jsx'
import Catalog from './pages/Catalog.jsx'
import ProductDetail from './pages/ProductDetail.jsx'
import About from './pages/About.jsx'
import Contact from './pages/Contact.jsx'
import NotFound from './pages/NotFound.jsx'
import Cart from './pages/Cart.jsx'
import Track from './pages/Track.jsx'

// Admin kodi faqat admin sahifasiga kirilganda yuklanadi (mijozlar uchun sayt yengil qoladi)
const AdminLogin = lazy(() => import('./pages/admin/AdminLogin.jsx'))
const AdminLayout = lazy(() => import('./pages/admin/AdminLayout.jsx'))
const AdminStats = lazy(() => import('./pages/admin/AdminStats.jsx'))
const AdminProducts = lazy(() => import('./pages/admin/AdminProducts.jsx'))
const AdminOrders = lazy(() => import('./pages/admin/AdminOrders.jsx'))
const AdminReviews = lazy(() => import('./pages/admin/AdminReviews.jsx'))

// Sahifa almashganda tepaga qaytish (animatsiyani kutmasdan)
function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

export default function App() {
  const location = useLocation()
  const { t } = useLang()
  const isAdmin = location.pathname.startsWith('/admin')

  // Kirish videosi faqat bosh sahifaga kirilganda va sessiyada bir marta ko'rsatiladi
  const [introDone, setIntroDone] = useState(() => isAdmin || location.pathname !== '/' || shouldSkipIntro())
  const finishIntro = useCallback(() => {
    try {
      sessionStorage.setItem(INTRO_SEEN_KEY, '1')
    } catch {
      /* ignore */
    }
    setIntroDone(true)
  }, [])

  if (isAdmin) {
    return (
      <Suspense fallback={<div className="min-h-screen bg-ink" />}>
        <Routes>
          <Route path="/admin" element={<AdminLogin />} />
          <Route element={<AdminLayout />}>
            <Route path="/admin/dashboard" element={<AdminStats />} />
            <Route path="/admin/products" element={<AdminProducts />} />
            <Route path="/admin/orders" element={<AdminOrders />} />
            <Route path="/admin/reviews" element={<AdminReviews />} />
          </Route>
          <Route path="/admin/*" element={<Navigate to="/admin" replace />} />
        </Routes>
      </Suspense>
    )
  }

  return (
    <>
      <a href="#main" className="skip-link">{t('nav.skip')}</a>
      {/* Kirish videosi saytni to'smaydi: sayt uning ORQASIDA darhol yuklanadi */}
      <AnimatePresence>{!introDone && <IntroLoader key="intro" onFinish={finishIntro} />}</AnimatePresence>

      <ScrollToTop />
      <Navbar />
      <Routes location={location}>
        <Route path="/" element={<PageTransition key="home"><Home /></PageTransition>} />
        <Route path="/catalog" element={<PageTransition key="catalog"><Catalog /></PageTransition>} />
        <Route path="/product/:id" element={<PageTransition key="product"><ProductDetail /></PageTransition>} />
        <Route path="/about" element={<PageTransition key="about"><About /></PageTransition>} />
        <Route path="/contact" element={<PageTransition key="contact"><Contact /></PageTransition>} />
        <Route path="/cart" element={<PageTransition key="cart"><Cart /></PageTransition>} />
        <Route path="/track" element={<PageTransition key="track"><Track /></PageTransition>} />
        <Route path="*" element={<PageTransition key="nf"><NotFound /></PageTransition>} />
      </Routes>
      <Footer />
      <FloatingContact />
    </>
  )
}
