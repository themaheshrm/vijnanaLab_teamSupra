import React, { lazy, Suspense, useEffect } from 'react';
import { HashRouter as Router, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import { Skeleton, ToastProvider } from './components/ui';

// Each route is its own chunk.
const Home = lazy(() => import('./pages/Home'));
const Subjects = lazy(() => import('./pages/Subjects'));
const SubjectView = lazy(() => import('./pages/SubjectView'));
const LabView = lazy(() => import('./pages/LabView'));
const AITutor = lazy(() => import('./pages/AITutor'));
const About = lazy(() => import('./pages/About'));
const Contact = lazy(() => import('./pages/Contact'));
const StudentDashboard = lazy(() => import('./pages/StudentDashboard'));
const TeacherDashboard = lazy(() => import('./pages/TeacherDashboard'));
const Login = lazy(() => import('./pages/Login'));
const Profile = lazy(() => import('./pages/Profile'));

const ScrollToTop = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
};

const PageFallback = () => (
  <div className="flex flex-col gap-3 p-6" aria-busy="true">
    <Skeleton className="h-8 w-64" label="Loading page" />
    <Skeleton className="h-4 w-full max-w-xl" />
    <Skeleton className="h-64 w-full" />
  </div>
);

const AppContent: React.FC = () => {
  const location = useLocation();
  const isLabView = /^\/subjects\/[\w-]+\/[\w-]+$/.test(location.pathname);
  const isLoginView = location.pathname === '/login';

  return (
    <div className="flex min-h-screen flex-col bg-ground text-ink">
      <ScrollToTop />
      <Navbar />
      <main id="main" className="flex flex-1 flex-col">
        <Suspense fallback={<PageFallback />}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/login" element={<Login />} />
            <Route path="/home" element={<Navigate to="/" replace />} />
            <Route path="/subjects" element={<Subjects />} />
            <Route path="/subjects/:subjectId" element={<SubjectView />} />
            <Route path="/subjects/:subjectId/:labId" element={<LabView />} />
            <Route path="/tutor" element={<AITutor />} />
            <Route path="/about" element={<About />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/student-dashboard" element={<StudentDashboard />} />
            <Route path="/teacher-dashboard" element={<TeacherDashboard />} />
            <Route path="/profile" element={<Profile />} />
          </Routes>
        </Suspense>
      </main>
      {!isLabView && !isLoginView && <Footer />}
    </div>
  );
};

function App() {
  return (
    <Router>
      <ToastProvider>
        <AppContent />
      </ToastProvider>
    </Router>
  );
}

export default App;
