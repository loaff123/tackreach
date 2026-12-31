// Reject duplicated keys, and do not silently round input numbers.
export function parse(text){
  const value=JSON.parse(text)
  const replay=value&&Object.hasOwn(value,'input')
  const stack=[]
  let pending=false
  for(const [token] of text.matchAll(/"(?:[^"\\]|\\.)*"(?:\s*:)?|[{}]|[-+0-9eE.]+/g)){
    if(token==='{'){
      stack.push({keys:new Set(),strict:pending||!replay||stack.at(-1)?.strict})
      pending=false
    }else if(token==='}')stack.pop()
    else if(token.endsWith(':')){
      const name=JSON.parse(token.slice(0,-1))
      const keys=stack.at(-1).keys
      if(keys.has(name))throw Error('Duplicate key')
      keys.add(name)
      pending=stack.length===1&&name==='input'
    }else if(/^[-0-9]/.test(token)&&(!Number.isFinite(+token)||
      (!replay||stack.at(-1)?.strict)&&(!/^-?\d+$/.test(token)||token==="-0")))
      throw Error('Use plain integers')
  }
  return value
}
