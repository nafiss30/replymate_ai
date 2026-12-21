export default function DashboardLoading() {
  return (
    <div className="animate-pulse space-y-6">
      <div className="space-y-2">
        <div className="h-3.5 w-36 rounded-lg bg-[#FED7AA]" />
        <div className="h-8 w-64 rounded-xl bg-[#FFEDD5]" />
        <div className="h-4 w-96 max-w-full rounded-lg bg-[#FFEDD5]" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[1, 2, 3, 4].map(item => (
          <div key={item} className="h-28 rounded-2xl border border-[#FED7AA]/70 bg-white p-5">
            <div className="h-3 w-24 rounded bg-[#FFEDD5]" />
            <div className="mt-5 h-8 w-16 rounded-lg bg-[#FED7AA]" />
          </div>
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-2">
        <div className="h-72 rounded-2xl border border-[#FED7AA]/70 bg-white" />
        <div className="h-72 rounded-2xl border border-[#FED7AA]/70 bg-white" />
      </div>
    </div>
  );
}
