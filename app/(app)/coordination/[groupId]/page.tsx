import { GroupView } from "./group-view";

export const metadata = { title: "Coordination group" };

export default async function GroupPage({ params }: { params: Promise<{ groupId: string }> }) {
  const { groupId } = await params;
  return <GroupView id={groupId} />;
}
