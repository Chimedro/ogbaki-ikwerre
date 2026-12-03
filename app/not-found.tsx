import Link from "next/link";

export default function NotFoundPage() {
  return (
    <div className="min-h-[75vh] bg-[#fcfaf5] flex items-center justify-center px-6 py-16">
      <div className="max-w-lg w-full bg-white rounded-2xl border border-gray-200 p-8 sm:p-10 shadow-sm text-center space-y-6">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-gray-900 text-amber-400 font-black text-2xl flex items-center justify-center border-2 border-amber-400">
          404
        </div>
        <div className="space-y-2">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900">
            Path Not Found in the Homeland
          </h1>
          <p className="text-sm text-gray-600 leading-relaxed">
            The lineage branch, archive record, or community page you requested
            could not be found—or may require signing in if it is restricted to
            verified community members.
          </p>
        </div>

        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Link
            href="/"
            className="rounded-xl bg-gray-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-gray-800"
          >
            Return Home
          </Link>
          <Link
            href="/explore"
            className="rounded-xl border border-gray-300 bg-white px-5 py-2.5 text-sm font-semibold text-gray-800 hover:bg-gray-50"
          >
            Knowledge Map
          </Link>
          <Link
            href="/search"
            className="rounded-xl border border-blue-200 bg-blue-50 px-5 py-2.5 text-sm font-semibold text-blue-800 hover:bg-blue-100"
          >
            Search Ogbaki
          </Link>
        </div>
      </div>
    </div>
  );
}
