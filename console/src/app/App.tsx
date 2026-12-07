import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { type ComponentType, type ReactNode, lazy } from 'react'
import { createBrowserRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'

import { DashboardPage } from '../features/dashboard/DashboardPage.tsx'
import { NotFoundPage } from '../shared/NotFoundPage.tsx'
import { Layout } from './Layout.tsx'
import { RequireRole } from './RequireRole.tsx'

/**
 * Every page but the dashboard is loaded when first opened, so the landing page downloads
 * only what it shows. Layout wraps the pages in Suspense.
 */
function page<M>(load: () => Promise<M>, name: keyof M) {
  return lazy(async () => ({ default: (await load())[name] as ComponentType }))
}

const ReportsPage = page(() => import('../features/reports/ReportsPage.tsx'), 'ReportsPage')
const NewslettersPage = page(() => import('../features/alerts/NewslettersPage.tsx'), 'NewslettersPage')
const NewsletterPage = page(() => import('../features/alerts/NewslettersPage.tsx'), 'NewsletterPage')
const NewsListPage = page(() => import('../features/cms/NewsPages.tsx'), 'NewsListPage')
const NewsPage = page(() => import('../features/cms/NewsPages.tsx'), 'NewsPage')
const HelpCentrePage = page(() => import('../features/cms/HelpPages.tsx'), 'HelpCentrePage')
const HelpArticlePage = page(() => import('../features/cms/HelpPages.tsx'), 'HelpArticlePage')
const AccountPage = page(() => import('../features/alerts/AccountPage.tsx'), 'AccountPage')
const UnsubscribePage = page(() => import('../features/alerts/UnsubscribePage.tsx'), 'UnsubscribePage')
const ModerationPage = page(() => import('../features/moderation/ModerationPage.tsx'), 'ModerationPage')
const EventReviewPage = page(() => import('../features/moderation/EventReviewPage.tsx'), 'EventReviewPage')
const NewsletterListPage = page(() => import('../features/alerts/NewsletterEditor.tsx'), 'NewsletterListPage')
const NewsletterEditorPage = page(() => import('../features/alerts/NewsletterEditor.tsx'), 'NewsletterEditorPage')

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
})

const moderator = (element: ReactNode) => <RequireRole role="Moderator">{element}</RequireRole>

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'reports', element: <ReportsPage /> },
      { path: 'newsletters', element: <NewslettersPage /> },
      { path: 'newsletters/:id', element: <NewsletterPage /> },
      { path: 'news', element: <NewsListPage /> },
      { path: 'news/:slug', element: <NewsPage /> },
      { path: 'help', element: <HelpCentrePage /> },
      { path: 'help/:slug', element: <HelpArticlePage /> },
      { path: 'account', element: <AccountPage /> },
      { path: 'unsubscribe', element: <UnsubscribePage /> },
      { path: 'moderation', element: moderator(<ModerationPage />) },
      { path: 'moderation/events/:id', element: moderator(<EventReviewPage />) },
      { path: 'moderation/newsletters', element: moderator(<NewsletterListPage />) },
      { path: 'moderation/newsletters/:id', element: moderator(<NewsletterEditorPage />) },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}
