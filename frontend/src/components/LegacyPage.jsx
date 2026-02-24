import { useEffect, useMemo, useState } from 'react';

function loadStyles(paths, attributeName) {
  const loadedLinks = [];

  for (const href of paths) {
    const existing = document.querySelector(`link[${attributeName}="${href}"]`);
    if (existing) {
      continue;
    }

    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.setAttribute(attributeName, href);
    document.head.appendChild(link);
    loadedLinks.push(link);
  }

  return () => {
    loadedLinks.forEach((link) => link.remove());
  };
}

function loadScripts(paths, attributeName) {
  const appendedScripts = [];

  return paths.reduce(async (previous, src) => {
    await previous;

    const existing = document.querySelector(`script[${attributeName}="${src}"]`);
    if (existing) {
      return;
    }

    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = src;
      script.async = false;
      script.setAttribute(attributeName, src);
      script.onload = resolve;
      script.onerror = () => reject(new Error(`Failed to load ${src}`));
      document.body.appendChild(script);
      appendedScripts.push(script);
    });
  }, Promise.resolve()).then(() => () => {
    appendedScripts.forEach((script) => script.remove());
  });
}

export default function LegacyPage({
  fragmentPath,
  scriptPaths = [],
  stylePaths = [],
  externalScriptPaths = [],
  externalStylePaths = [],
  transformHtml = (html) => html,
}) {
  const [markup, setMarkup] = useState('');
  const [error, setError] = useState('');

  const allStyles = useMemo(
    () => [...stylePaths, ...externalStylePaths],
    [stylePaths, externalStylePaths]
  );
  const allScripts = useMemo(
    () => [...externalScriptPaths, ...scriptPaths],
    [externalScriptPaths, scriptPaths]
  );

  useEffect(() => {
    let cancelled = false;

    fetch(fragmentPath)
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Could not load ${fragmentPath}`);
        }
        return response.text();
      })
      .then((html) => {
        if (!cancelled) {
          setMarkup(transformHtml(html));
          setError('');
        }
      })
      .catch((fetchError) => {
        if (!cancelled) {
          setError(fetchError.message);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [fragmentPath, transformHtml]);

  useEffect(() => {
    if (!markup) {
      return undefined;
    }

    const unloadStyles = loadStyles(allStyles, 'data-route-style');
    let unloadScripts = () => {};
    let active = true;

    loadScripts(allScripts, 'data-route-script')
      .then((cleanup) => {
        if (!active) {
          cleanup();
          return;
        }
        unloadScripts = cleanup;
      })
      .catch((scriptError) => {
        console.error(scriptError);
      });

    return () => {
      active = false;
      unloadScripts();
      unloadStyles();
    };
  }, [allScripts, allStyles, markup]);

  if (error) {
    return <main className="container" style={{ padding: '40px 20px' }}>{error}</main>;
  }

  if (!markup) {
    return <main className="container" style={{ padding: '40px 20px' }}>Loading...</main>;
  }

  return <div dangerouslySetInnerHTML={{ __html: markup }} />;
}
