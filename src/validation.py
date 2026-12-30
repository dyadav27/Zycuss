"""Conservative checks for the supplied English playbook. Never legal approval."""
import re
import json
from pathlib import Path

RULES = json.loads((Path(__file__).resolve().parents[1]/'data/rules.json').read_text(encoding='utf8'))
TIMING = {
    'payment': r'(?:within\s+(\d+)\s+days|net\s*(\d+))',
    'renewal': r'(?:non-renewal|renewal notice|notice)[^.]{0,40}?(\d+)\s+days?(?=\s+(?:prior|before))',
    'termination': r'terminat\w*\s+for convenience\s+(?:upon|with)\s+(\d+)\s+days?[’\x27]?\s+written notice'
}


def issue(reason):
    return {'issue': reason}


def term(topic, text):
    hits=list(re.finditer(TIMING[topic],text,re.I))
    if len(hits)!=1 or re.search(r'\b(except|unless otherwise|business days|notwithstanding|no earlier|not within)\b',text,re.I):
        return None
    m=hits[0]
    start,end=m.span(m.lastindex)
    return int(text[start:end]),text[:start]+'#'+text[end:]


def timing_edit(topic,q,edit,minimum):
    source=term(topic,q)
    target=term(topic,edit)
    if not source or not target or not source[0]<minimum<=target[0]:
        return False
    before,after=source[1],target[1]
    if topic!='renewal' or re.search('without penalty|penalty-free',q,re.I):
        return after==before
    if before.endswith('.') and after.startswith(before[:-1]+', and '):
        after=before+' '+after[len(before)+5:]
    if not after.startswith(before):
        return False
    suffix=after[len(before):].strip()
    if re.fullmatch(r'(?:the |this )?(?:auto-)?renewal (?:may|can) be cancel(?:l)?ed (?:by either party )?without (?:any )?penalty(?: by either party)?\.',suffix,re.I):
        return True
    return bool(re.fullmatch(r'(?:either party|the customer|customer|each party) (?:may|can|shall have the right to) cancel(?: (?:the |this |any )?(?:renewal|auto-renewal|automatic renewal|renewal of (?:this|the) agreement))? without (?:any )?penalty\.',after[len(before):].strip(),re.I))


def complex_edit(topic,q,edit):
    # Reject changes to scope outside the vocabulary of the source and rule.
    e=edit.lower()
    if re.search(r'[^a-z\s,.\x27’\-()]|\b(no|not|except|unless|sole|additional|including|only|unlimited|waive|assign|license|irrevocable)\b',e):
        return False
    tokens=lambda s:set(re.findall('[a-z]+',s.lower()))
    allowed=tokens(q+' '+RULES[topic]['rule'])
    if topic!='indemnity':
        return False
    allowed |= tokens("each party the other indemnifying its respective parties own")
    return (tokens(e)<=allowed and e.count('indemnify')==1 and e.count('.')==1
            and bool(re.match(r'each party shall indemnify,? defend,? and hold (?:harmless the other(?: party)?|the other(?: party)? harmless) ',e))
            and all(word in e for word in ('claims','damages','liabilities','expenses'))
            and bool(re.search(r"arising (?:out of|from) (?:the indemnifying party['’]s|its(?: own)?|that party['’]s) use of the services\.$",e))
            and not re.search(r'\b(vendor|customer)\b',e))


def cap_period(text):
    pattern = re.compile(
        r"\\b(?:fees|payments)[^.]{0,100}?\\b(?:(?:[a-z-]+\\s*)?\\(\\s*(\\d+)\\s*\\)|(\\d+))\\s+months?\\b",
        re.I,
    )
    hits = list(pattern.finditer(text))
    if len(hits) != 1:
        return None
    match = hits[0]
    group = 1 if match.group(1) else 2
    return int(match.group(group)), match.start(group), match.end(group)


def verify(stage,topic,item,row):
    source=item['original']
    policy=RULES.get(topic)
    q=row.get('quote','')
    if (item.get('policy')!=policy or not row.get('ref') or row['ref']!=item['ref']
            or len(q.strip())<4 or source.count(q)!=1 or any(not v.strip() for v in row.values())):
        return issue('The source reference, quoted evidence or rule could not be verified.')
    minimum=int(re.search(r'\d+',policy['rule'])[0]) if topic in TIMING else None
    if stage=='redlines':
        if item['evidence'] not in q: return issue('Evidence outside the target.')
        explanation=row.get('resolution','')
        if (re.search(r'\b(?:GDPR|HIPAA|statutory|illegal|legally required|contract is approved)\b',explanation,re.I)
                or set(re.findall(r'\d+',explanation))-set(re.findall(r'\d+',q+' '+row['edit']+' '+policy['rule']))):
            return issue('Replacement reasoning includes unsupported assertions.')
        edit=row['edit'].strip()
        if q.endswith('.') and not edit.endswith(('.', '!', '?')):
            edit+='.'
        if topic in TIMING:
            for mark,replacement in [('‑','-'),('’',"'"),(' ',' '),(' ',' ')]:
                if mark not in q:
                    edit=edit.replace(mark,replacement)
        row['edit']=edit
        if topic=='data':
            # Splice only the data allocation. The rest of the vendor sentence stays verbatim.
            prefix='All data, insights, and derivative works '
            if not q.startswith(prefix) or q+', and Vendor may use' not in source:
                return issue('Cannot safely isolate data from other intellectual property.')
            owner=r'Zycus,?\s*\(?or its customer,? where applicable\)?'
            scope=r'all data processed under (?:this|the) agreement'
            title=r'(?:(?:shall |will )?(?:remains?|be) (?:the )?(?:sole )?property of|(?:shall |will )?be owned by|is (?:the )?property of|belongs to)'
            sentence=edit.rstrip('.')
            if not (re.fullmatch(scope+' '+title+' '+owner,sentence,re.I) or
                    re.fullmatch(owner+r' (?:shall |will )?(?:own|retain ownership of) '+scope,sentence,re.I)):
                return issue('Data ownership or scope could not be verified. Preserve separate rights.')
            row['edit']=sentence+'. Insights and derivative works '+q[len(prefix):]
            return row
        if item['evidence'] not in q or edit==q:
            return issue('The edit targets a different passage.')
        if topic in TIMING:
            ok=timing_edit(topic,q,edit,minimum)
        elif topic=='cap':
            source_cap = cap_period(q)
            target_cap = cap_period(edit)
            if source_cap and target_cap:
                normalized_source = q[:source_cap[1]] + '#' + q[source_cap[2]:]
                normalized_edit = edit[:target_cap[1]] + '#' + edit[target_cap[2]:]
                ok = source_cap[0] > 12 and target_cap[0] == 12 and normalized_source == normalized_edit
            else:
                ok = False
        else:
            if topic=='indemnity':
                scope=re.search(r'Customer shall indemnify[^.]*\.\s*Vendor shall have no indemnification obligations[^.]*\.',source,re.I)
            else:
                scope=None
            ok=scope and scope[0]==q and complex_edit(topic,q,edit)
        return row if ok else issue('Check the proposed scope, obligations and policy terms. Draft withheld.')
    status=row['status']
    if (status not in ('Deviation','Compliant','Ambiguous','Insufficient evidence','Policy gap')
            or row['confidence'] not in ('High','Medium','Low') or row['risk'] not in ('High','Moderate','Low')
            or row['human'] not in ('yes','no') or row['propose'] not in ('yes','no')
            or (status!='Deviation' and row['propose']=='yes')):
        return issue('Inconsistent assessment or recommendation.')
    reasoning=' '.join(row[k] for k in ('why','impact','basis','negotiate'))
    if re.search(r'\b(?:GDPR|HIPAA|statutory|illegal|legally required|contract is approved|must pay a penalty)\b',reasoning,re.I):
        return issue('An unsupported legal assertion needs review.')
    if set(re.findall(r'\d+',reasoning))-set(re.findall(r'\d+',source+' '+str(policy))):
        return issue('The explanation introduces an unsupported number.')
    if topic=='cap':
        source_cap = cap_period(source)
        quoted_cap = cap_period(q)
        if not source_cap or not quoted_cap or source_cap[0] != quoted_cap[0]:
            return issue('The fees-based liability-cap period could not be verified.')
        expected = 'Compliant' if source_cap[0] <= 12 else 'Deviation'
        if status != expected:
            return issue('The liability-cap status does not match the 12-month ceiling.')
        if status == 'Deviation' and row['propose'] != 'yes':
            return issue('A clear above-ceiling cap requires a proposed correction.')
        if status == 'Compliant' and row['propose'] != 'no':
            return issue('A cap within the ceiling must not be marked for redlining.')
        return row
    if topic=='law':
        return issue('Counsel must verify the jurisdiction and neutrality.')
    if not policy:
        return row if status=='Policy gap' and 'consequential' in source.lower() else issue('Outside the supplied playbook.')
    if status=='Policy gap':
        return issue('A rule exists. Verify applicability with counsel.')
    if status in ('Ambiguous','Insufficient evidence'):
        return row
    if topic in TIMING:
        t=term(topic,source)
        if not t or str(t[0]) not in q or (status=='Deviation')!=(t[0]<minimum):
            return issue('The quoted period does not substantiate this result.')
        if topic=='renewal' and not re.search('without penalty|penalty-free',source,re.I):
            if status=='Compliant' or re.search(r'(?:imposes|charges|incurs|requires) (?:a )?penalty',reasoning,re.I):
                return issue('Penalty-free cancellation is unconfirmed.')
            row['context']='Cancellation without penalty is a proposed safeguard. The text establishes no penalty.'
    elif topic=='data':
        if status=='Deviation' and not re.search('data',q,re.I):
            return issue('The evidence does not identify processed data.')
        if status=='Deviation' and not re.search(r'data[^.]*owned by vendor|vendor owns[^.]*data',source,re.I):
            return issue('Ownership direction needs confirmation.')
        if status=='Compliant' and not re.search(r'data processed[^.]*property of zycus[^.]*customer',source,re.I):
            return issue('Customer ownership is unclear.')
        row['context']='Review insights, derivative rights and vendor reuse separately. The ownership rule covers processed data.'
    elif topic=='indemnity':
        if not re.search('indemnif',q,re.I):
            return issue('The evidence does not identify indemnification.')
        if status=='Deviation' and not re.search(r'customer shall indemnify.*vendor shall have no indemnification',source,re.I|re.S):
            return issue('Confirm which parties owe indemnity.')
        if status=='Compliant' and not re.search(r'each party shall indemnify the other',source,re.I):
            return issue('Reciprocity is unclear.')
    return row
