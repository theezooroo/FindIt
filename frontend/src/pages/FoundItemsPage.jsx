import ItemDiscoveryView from '../components/ItemDiscoveryView.jsx';

export default function FoundItemsPage() {
  return (
    <ItemDiscoveryView
      itemType="found"
      title="Found Items"
      description="Browse items found on campus and waiting to be returned."
    />
  );
}
