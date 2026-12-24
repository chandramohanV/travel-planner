// Shown for an address that leads nowhere, such as a deleted trip.
import { BottomBar } from '../components/BottomBar';
import { Page, PageTitle } from '../components/Page';
import { useTrips } from '../state/trips';

export function NotFound() {
  const where = useTrips().access === 'owner' ? 'Trips' : 'the trip';
  return (
    <Page title="Not found" footer={<BottomBar isTripsSection={false} />}>
      <PageTitle>Not found</PageTitle>
      <p>This page does not exist. It may have been deleted. Go to {where} to find what you need.</p>
    </Page>
  );
}
