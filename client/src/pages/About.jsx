import { Link } from 'react-router-dom';

export default function About() {
  return (
    <section className="about">
      <img src="/images/collection.jpg" alt="Колекцијата на VELA" />
      <div>
        <h1>За Нас</h1>
        <p className="lede">
          VELA започна како продавница за спортска облека на Instagram. Сега целата колекција е достапна и на веб,
          каде што сама избираш производ, големина и боја, нарачуваш и ја следиш доставата.
        </p>
        <p className="lede">
          Нудиме хеланки, топови, шорцеви и комплети во мирни, природни бои, наменети за тренинг, јога, пилатес и секојдневие.
        </p>
        <div className="buy-row">
          <Link className="button" to="/katalog">Производи</Link>
          <Link className="button ghost" to="/forum">Форум</Link>
        </div>
      </div>
    </section>
  );
}
