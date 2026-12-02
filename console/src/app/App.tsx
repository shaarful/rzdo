import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { createBrowserRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'

import { AccountPage } from '../features/alerts/AccountPage.tsx'
import { NewsletterEditorPage, NewsletterListPage } from '../features/alerts/NewsletterEditor.tsx'
import { NewsletterPage, NewslettersPage } from '../features/alerts/NewslettersPage.tsx'
import { UnsubscribePage } from '../features/alerts/UnsubscribePage.tsx'
import { HelpArticlePage, HelpCentrePage } from '../features/cms/HelpPages.tsx'
import { NewsListPage, NewsPage } from '../features/cms/NewsPages.tsx'
import { DashboardPage } from '../features/dashboard/DashboardPage.tsx'
import { EventReviewPage } from '../features/moderation/EventReviewPage.tsx'
import { ModerationPage } from '../features/moderation/ModerationPage.tsx'
import { ReportsPage } from '../features/reports/ReportsPage.tsx'
import { NotFoundPage } from '../shared/NotFoundPage.tsx'
import { Layout } from './Layout.tsx'
import { RequireRole } from './RequireRole.tsx'

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
})

const moderator = (page: ReactNode) => <RequireRole role="Moderator">{page}</RequireRole>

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
