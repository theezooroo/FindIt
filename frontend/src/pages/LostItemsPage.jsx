import ItemDiscoveryView from '../components/ItemDiscoveryView.jsx';

export default function LostItemsPage() {
  return (
    <ItemDiscoveryView
      itemType="lost"
      title="Lost Items"
      description="Explore belongings reported missing around campus."
    />
  );
}
