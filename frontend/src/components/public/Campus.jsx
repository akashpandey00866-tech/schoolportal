import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight } from 'lucide-react';

const examples = [
  ['lab', 'Science lab', /lab\b|laboratory|science/i],
  ['playground', 'Playground', /sports|playground|playing field|football/i],
  ['library', 'Library', /library|reading/i],
];

export default function Campus({ items, illustrations, full = false }) {
  const [failed, setFailed] = useState([]);
  const cards = items.map(item => ({
    ...item, art: examples.find(([, , pattern]) => pattern.test(item.title))?.[0],
  }));
  if (illustrations) {
    for (const [art, title] of examples) {
      if (!cards.some(card => card.art === art)) cards.push({ art, title, example: true });
    }
  }
  if (!cards.length) return null;
  const visible = full ? cards : cards.slice(0,3);
  return <section className="home-wrap campus" id="campus">
    <span className="home-kicker">Campus life</span>
    <div className="home-row"><h2>{full ? 'Learning spaces' : 'Explore facilities'}</h2>
      {!full && <Link to="/facilities">View all <ArrowRight size={18}/></Link>}
    </div>
    {visible.some(item => item.example) && <p>Illustrated examples are for reference. <Link to="/contact">Ask the office</Link> about availability.</p>}
    <div className="campus-grid">
      {visible.map(({id, imageUrl, title, body, art, example}) => {
        const real = imageUrl && !failed.includes(imageUrl);
        const src = '/landing/' + art;
        return <article key={id || title}>
          {real ? <img src={imageUrl} alt={title} loading="lazy" onError={() => setFailed(old => [...old,imageUrl])}/> :
            illustrations && art && <figure><img loading="lazy" alt={'Illustration of a ' + title.toLowerCase()}
              src={src+'-640.webp'} srcSet={src+'-640.webp 640w, '+src+'-1200.webp 1200w'}
              sizes="(max-width: 700px) 92vw, 33vw"/><small>AI illustration</small></figure>}
          <div><h3>{title}</h3>
            {body && <p>{body}</p>}
            <Link to={example ? '/contact' : full ? '/gallery' : '/facilities'}>
              {example ? 'Ask about availability' : full ? 'School gallery' : 'Explore facilities'} <ArrowUpRight size={17}/>
            </Link>
          </div>
        </article>;
      })}
    </div>
  </section>;
}
