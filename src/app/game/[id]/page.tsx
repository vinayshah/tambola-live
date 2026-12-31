import Tambola from "@/components/tambola";
export default async function GamePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Tambola roomId={id.toUpperCase()} />;
}
