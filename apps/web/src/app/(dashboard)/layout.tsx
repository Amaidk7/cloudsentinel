import Sidebar from "@/components/Sidebar";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen lg:flex">
      <Sidebar />
      <main className="w-full max-w-6xl flex-1 px-5 py-8 lg:px-10 lg:py-10">{children}</main>
    </div>
  );
}
