import PostPreview from "./components/PostPreview";
import {getPostMetadata} from "./components/PostsService";

const HomePage = () => {

    const postsMetaData = getPostMetadata();

    const postsPreview = postsMetaData.map((post) =>(
      <PostPreview key={post.slug} {...post} />
    ));

    return (
      <>
        <section className="mb-12">
          <div className="rounded-2xl border border-stone-700 bg-gradient-to-br from-stone-800 to-stone-900 p-10 md:p-12 shadow-lg">
            <h1 className="text-3xl md:text-4xl font-bold text-stone-50 mb-4">Moedim.dev — Perspectives on Faith, History, and Life</h1>
            <p className="mt-3 text-lg text-stone-300 leading-relaxed">
              Exploring Jewish tradition and identity with the belief in Yeshua as Messiah, 
              interpreting both the Hebrew Scriptures and the Messianic Writings through a distinctly Jewish lens.
            </p>
            <div className="mt-8 flex gap-4">
              <a href="#latest" className="btn">Read latest</a>
              <a href="/about" className="inline-flex items-center px-6 py-2 rounded-lg border-2 border-amber-500 text-amber-400 font-medium hover:bg-amber-950 hover:border-amber-400 transition-colors">About</a>
            </div>
          </div>
        </section>
        <section id="latest" className="grid grid-cols-1 md:grid-cols-2 gap-6">{postsPreview}</section>
      </>
    )
}

export default HomePage;