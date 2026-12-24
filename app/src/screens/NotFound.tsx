// Shown for an address that leads nowhere, such as a deleted trip.
import { BottomBar } from '../components/BottomBar';
import { Page, PageTitle } from '../components/Page';

export function NotFound() {
  return (
    <Page title="Not found" footer={<BottomBar isTripsSection={false} />}>
      <PageTitle>Not found</PageTitle>
      <p>This page does not exist. It may have been deleted. Go to Trips to find what you need.</p>
    </Page>
  );
}
