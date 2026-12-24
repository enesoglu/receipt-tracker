/** Paper symbol used when a list response has no receipt photo. */
export function ReceiptThumbnail({ blank = false }: { blank?: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 40 52"
      className="block h-13 w-10 shrink-0 rounded-check bg-document text-camera"
    >
      <rect
        x="0.75"
        y="0.75"
        width="38.5"
        height="50.5"
        rx="4"
        fill="none"
        stroke="currentColor"
        strokeOpacity=".18"
        strokeWidth="1.5"
      />
      {blank ? (
        <rect
          x="8"
          y="12"
          width="24"
          height="28"
          rx="3"
          fill="currentColor"
          fillOpacity=".18"
        />
      ) : (
        <>
          <path
            d="M10 9.5h20m-11 35h14"
            stroke="currentColor"
            strokeWidth="3"
          />
          <path
            d="M7 18h14m6 0h6M7 24h14m6 0h6M7 30h14m6 0h6M7 36h14m6 0h6"
            stroke="currentColor"
            strokeOpacity=".42"
            strokeWidth="1.5"
          />
        </>
      )}
    </svg>
  );
}
