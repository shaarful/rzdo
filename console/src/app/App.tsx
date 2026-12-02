import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createBrowserRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'

import { DashboardPage } from '../features/dashboard/DashboardPage.tsx'
import { EventReviewPage } from '../features/moderation/EventReviewPage.tsx'
import { ModerationPage } from '../features/moderation/ModerationPage.tsx'
import { NotFoundPage } from '../shared/NotFoundPage.tsx'
import { Layout } from './Layout.tsx'
import { RequireRole } from './RequireRole.tsx'

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1 } },
})

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { index: true, element: <DashboardPage /> },
      {
        path: 'moderation',
        element: (
          <RequireRole role="Moderator">
            <ModerationPage />
          </RequireRole>
        ),
      },
      {
        path: 'moderation/events/:id',
        element: (
          <RequireRole role="Moderator">
            <EventReviewPage />
          </RequireRole>
        ),
      },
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
