"use client";

export default function TryAgainButton() {
    return (
        <button type="button" className="btn" onClick={() => location.reload()}>
            Try again
        </button>
    );
}
