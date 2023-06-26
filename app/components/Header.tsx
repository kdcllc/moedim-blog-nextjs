import Link from "next/link";
import Image from "next/image";

const Header = () => {
    return (
        <>
                <header>
      <div className="text-center bg-slate-800 p-8 my-6 rounded-md">
        <Link href="/">
          <Image
            src="/images/logo.png"
            width={150}
            height={150}
            className="mx-auto"
            alt={"logo"}
          />
        </Link>

        <p className="text-slate-300 mt-4">Welcome</p>
      </div>
    </header>
        </>
    )
}

export default Header;