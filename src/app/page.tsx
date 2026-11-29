import Inventory from "@/components/Inventory";

export default function Home() {
  return (
    <>
      <header className="masthead">
        <div className="masthead-inner">
          <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
            <rect width="34" height="34" rx="4" fill="#8ba7d4" />
            <g fill="#14171c">
              <rect x="6" y="9" width="3" height="16" />
              <rect x="11" y="9" width="1.5" height="16" />
              <rect x="14.5" y="9" width="4" height="16" />
              <rect x="20.5" y="9" width="1.5" height="16" />
              <rect x="24" y="9" width="4" height="16" />
            </g>
          </svg>
          <h1>Pantry</h1>
        </div>
      </header>
      <main>
        <Inventory />
      </main>
    </>
  );
}
