import Link from "next/link";
import Image from "next/image";

const Header = () => {
    return (
        <>
                <header>
      <div className="text-center bg-slate-800 p-8 my-6 rounded-md">
        <Image
          src="/images/logo.png"
          width={150}
          height={150}
          className="mx-auto"
          alt={"logo"}
        />
        <Link href="/">
          <h1 className="text-2xl text-white font-bold mt-4">Moedim.dev</h1>
        </Link>
        <p className="text-slate-300">Welcome to G-d's appointed times. 💻</p>
      </div>
    </header>
        </>
    )
}

export default Header;