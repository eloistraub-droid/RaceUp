import { GameRoom } from '../../game-room';
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <GameRoom id={(await params).id} host={false} />;
}
